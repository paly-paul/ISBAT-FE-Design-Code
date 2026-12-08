// Application Payment: part 2 — Import from Enquiry pop-up
// (docs/admission-unit-tests/2-admission-flow/APPLICATION_PAYMENT_UNIT_TESTS.md).
// Note: the page's "Import from Enquiry" button is hidden for now (the
// Enquiry dropdown does this job), so the pop-up is tested on its own. It
// lists built-in sample rows, not live enquiries.
import { describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { renderUi } from '../../helpers/ui'
import { ImportSourceModal } from '@/components/modals/admission/ImportSourceModal'

function open() {
  const onClose = vi.fn()
  const r = renderUi(<ImportSourceModal isOpen onClose={onClose} showToast={vi.fn()} />)
  return { ...r, onClose }
}
const rows = () => document.querySelectorAll('tbody tr').length
const search = () => screen.getByPlaceholderText('Search by name, phone, email, ref or programme...')

describe('Import from Enquiry pop-up (ImportSourceModal)', () => {
  it('renders nothing when closed', () => {
    const { container } = renderUi(<ImportSourceModal isOpen={false} onClose={vi.fn()} showToast={vi.fn()} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('lists the enquiries with nothing selected, and Import off', () => {
    open()
    expect(rows()).toBe(6)
    expect(screen.getByText('No record selected')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Import to Application Payment/ })).toBeDisabled()
  })

  it.each([
    ['name', 'nakato', 'ENQ-2026-0041'],
    ['phone', '788 001', 'ENQ-2026-0043'],
    ['email', 'okello.j@', 'ENQ-2026-0042'],
    ['ref', 'enq-2026-0044', 'ENQ-2026-0044'],
    ['programme', 'nursing', 'ENQ-2026-0046'],
  ])('searches by %s', async (_by, term, ref) => {
    const { user } = open()
    await user.type(search(), term)
    expect(rows()).toBe(1)
    expect(screen.getByText(ref)).toBeInTheDocument()
  })

  it('shows the picked row', async () => {
    const { user } = open()
    await user.click(screen.getByText('Atim Connie'))
    expect(screen.getByText((_, el) => el?.tagName === 'SPAN' && el.textContent === 'Selected: Atim Connie — BCom. Accounting')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Import to Application Payment/ })).toBeEnabled()
  })

  it('imports and shows "Enquiry Imported!"', async () => {
    const { user, onClose } = open()
    await user.click(screen.getByText('Atim Connie'))
    await user.click(screen.getByRole('button', { name: /Import to Application Payment/ }))
    expect(screen.getByText('Enquiry Imported!')).toBeInTheDocument()
    expect(screen.getByText('Atim Connie (BCom. Accounting) has been imported to Application Payment.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Continue/ }))
    expect(onClose).toHaveBeenCalled()
  })

  it('closes on Cancel and stays open on a background click', async () => {
    const { user, onClose } = open()
    await user.click(document.querySelector('.modal-overlay') as HTMLElement)
    expect(onClose).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
