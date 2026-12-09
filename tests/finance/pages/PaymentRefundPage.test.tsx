// Payment Refund: part 3 "The whole page"
// (docs/finance-unit-tests/2-payment-collection/PAYMENT_REFUND_UNIT_TESTS.md).
// The three tabs (tested on their own) are stand-ins that show the props the
// page passes and keep a counter, so a fresh tab can be told apart.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { useState } from 'react'
import { renderUi } from '../../helpers/ui'

const perms: Record<string, boolean> = {}
vi.mock('@/hooks/users/usePagePermissions', () => ({ usePagePermissions: () => perms }))

function stand(name: string) {
  return function Tab(p: { permissionsCreate: boolean; onRefunded?: (rows: [string, string][]) => void }) {
    const [n, setN] = useState(0)
    return (
      <div data-testid="tab">
        {name} create={String(p.permissionsCreate)} picks={n}
        <button onClick={() => setN(x => x + 1)}>pick</button>
        {p.onRefunded && <button onClick={() => p.onRefunded!([['Ledger', 'Tuition Fee'], ['Amount', 'Shilling 1,000']])}>refunded</button>}
      </div>
    )
  }
}
vi.mock('@/app/finance/payment-refund/_components/RejectedTab', () => ({ RejectedTab: stand('rejected') }))
vi.mock('@/app/finance/payment-refund/_components/PassoutLibraryDepositTab', () => ({ PassoutLibraryDepositTab: stand('passout') }))
vi.mock('@/app/finance/payment-refund/_components/FakeCertTab', () => ({ FakeCertTab: stand('fake') }))

import Page from '@/app/finance/payment-refund/page'

beforeEach(() => {
  for (const k of Object.keys(perms)) delete perms[k]
  perms.add = true
})

describe('Payment Refund page', () => {
  it('opens on Passout / Library Deposit with three tabs', () => {
    renderUi(<Page />)
    expect(screen.getByText('Payment Console - Refund')).toBeInTheDocument()
    for (const t of ['Passout / Library Deposit', 'Rejected by Registrar', 'Fake-Certificate Termination'])
      expect(screen.getByRole('button', { name: t })).toBeInTheDocument()
    expect(screen.getByTestId('tab')).toHaveTextContent('passout')
  })
  it('clicking a tab opens it', async () => {
    const { user } = renderUi(<Page />)
    await user.click(screen.getByRole('button', { name: 'Rejected by Registrar' }))
    expect(screen.getByTestId('tab')).toHaveTextContent('rejected')
    await user.click(screen.getByRole('button', { name: 'Fake-Certificate Termination' }))
    expect(screen.getByTestId('tab')).toHaveTextContent('fake')
  })
  it('switching tabs starts the tab fresh', async () => {
    const { user } = renderUi(<Page />)
    await user.click(screen.getByRole('button', { name: 'Rejected by Registrar' }))
    await user.click(screen.getByText('pick'))
    expect(screen.getByTestId('tab')).toHaveTextContent('picks=1')
    await user.click(screen.getByRole('button', { name: 'Passout / Library Deposit' }))
    await user.click(screen.getByRole('button', { name: 'Rejected by Registrar' }))
    expect(screen.getByTestId('tab')).toHaveTextContent('picks=0')
  })
  it.each([[true], [false]])('add permission %s is passed to every tab', async add => {
    perms.add = add
    const { user } = renderUi(<Page />)
    for (const t of ['Passout / Library Deposit', 'Rejected by Registrar', 'Fake-Certificate Termination']) {
      await user.click(screen.getByRole('button', { name: t }))
      expect(screen.getByTestId('tab')).toHaveTextContent(`create=${add}`)
    }
  })
  it('a recorded refund shows the "Refund Recorded" pop-up', async () => {
    const { user } = renderUi(<Page />)
    await user.click(screen.getByRole('button', { name: 'Rejected by Registrar' }))
    await user.click(screen.getByText('refunded'))
    expect(screen.getByText('Refund Recorded')).toBeInTheDocument()
    expect(screen.getByText('Tuition Fee')).toBeInTheDocument()
    expect(screen.getByText('Shilling 1,000')).toBeInTheDocument()
  })
})
