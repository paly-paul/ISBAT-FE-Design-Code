// Ledger Adjustments: part 3 "Pages"
// (docs/finance-unit-tests/5-outside-finance-menu/LEDGER_ADJUSTMENTS_UNIT_TESTS.md).
// The page is still a demo with built-in students and ledger rows; the
// Adjust pop-up (tested on its own) is a stand-in.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import { renderUi } from '../../helpers/ui'

const perms: Record<string, boolean> = {}
vi.mock('@/hooks/users/usePagePermissions', () => ({ usePagePermissions: () => perms }))
vi.mock('@/components/modals/finance/AdjustLedgerModal', () => ({
  AdjustLedgerModal: (p: { isOpen: boolean; target: { feeType: string; semester: string } | null }) =>
    p.isOpen ? <div role="dialog" aria-label="Adjust">adjust {p.target?.feeType} {p.target?.semester}</div> : null,
}))

import Page from '@/app/finance/ledger-adjustments/page'

type User = ReturnType<typeof renderUi>['user']
const box = () => screen.getByPlaceholderText('e.g. ISB/2026/0021 or Alice')
const title = () => screen.getByText(/^Historical Ledger — /).textContent
const expand = (user: User) => user.click(screen.getByLabelText('Expand Historical Semesters'))

beforeEach(() => {
  for (const k of Object.keys(perms)) delete perms[k]
  perms.edit = true
})

describe('Ledger Adjustments', () => {
  it('opens on the first demo student with the records hidden', () => {
    renderUi(<Page />)
    expect(title()).toContain('Tumukunde Alice Grace · ISB/2026/0021')
    expect(screen.getByText(/Historical records hidden. Enable toggle above with authorised credentials to expand./)).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })
  it('ticking Expand shows the two ledger rows', async () => {
    const { user } = renderUi(<Page />)
    await expand(user)
    const rows = screen.getAllByRole('row').slice(1).map(r => within(r).getAllByRole('cell').slice(0, 4).map(c => c.textContent))
    expect(rows).toEqual([
      ['S1 2025', 'Tuition Fee', 'USD 750', 'USD 750 ✓'],
      ['S1 2025', 'NCHE Fee', 'UGX 20,000', 'UGX 20,000 ✓'],
    ])
  })
  it('typing lists up to 8 matching students', async () => {
    const { user } = renderUi(<Page />)
    await user.type(box(), 'ISB')
    expect(screen.getAllByRole('button', { name: /ISB\/2026/ })).toHaveLength(5)
    await user.clear(box())
    await user.type(box(), 'okello')
    expect(screen.getAllByRole('button', { name: /ISB\/2026/ })).toHaveLength(1)
  })
  it('picking one from the list loads it, hides the records and says so', async () => {
    const { user } = renderUi(<Page />)
    await expand(user)
    await user.type(box(), 'Nakato')
    await user.click(screen.getByRole('button', { name: /ISB\/2026\/0023/ }))
    expect(title()).toContain('Nakato Sarah Bridget · ISB/2026/0023')
    expect(box()).toHaveValue('ISB/2026/0023')
    expect(screen.getByLabelText('Expand Historical Semesters')).not.toBeChecked()
    expect(screen.getByText('Student ledger loaded.')).toBeInTheDocument()
  })
  it('Load Ledger with nothing typed', async () => {
    const { user } = renderUi(<Page />)
    await user.click(screen.getByRole('button', { name: /Load Ledger/ }))
    expect(screen.getByText('Enter a student number or name.')).toBeInTheDocument()
  })
  it('Load Ledger with no match', async () => {
    const { user } = renderUi(<Page />)
    await user.type(box(), 'Zed')
    await user.click(screen.getByRole('button', { name: /Load Ledger/ }))
    expect(screen.getByText('Student not found.')).toBeInTheDocument()
    expect(title()).toContain('ISB/2026/0021')
  })
  it('Load Ledger with a match loads the first one', async () => {
    const { user } = renderUi(<Page />)
    await user.type(box(), 'grace')
    await user.click(screen.getByRole('button', { name: /Load Ledger/ }))
    expect(title()).toContain('Tumukunde Alice Grace')
    await user.clear(box())
    await user.type(box(), '0020')
    await user.click(screen.getByRole('button', { name: /Load Ledger/ }))
    expect(title()).toContain('Mugisha David Kalisa · ISB/2026/0020')
  })
  it('Adjust opens the pop-up for that row', async () => {
    const { user } = renderUi(<Page />)
    await expand(user)
    await user.click(document.querySelectorAll('.act-trigger')[1] as HTMLElement)
    await user.click(screen.getByRole('button', { name: /Adjust/ }))
    expect(screen.getByRole('dialog', { name: 'Adjust' })).toHaveTextContent('adjust NCHE Fee S1 2025')
  })
  it('no edit permission: no Adjust', async () => {
    delete perms.edit
    const { user } = renderUi(<Page />)
    await expand(user)
    const trigger = document.querySelector('.act-trigger') as HTMLElement | null
    if (trigger) await user.click(trigger)
    expect(screen.queryByRole('button', { name: /Adjust/ })).not.toBeInTheDocument()
  })
})
