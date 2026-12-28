// The QR image and Verify QR on Student Profile's ID Card tab.
import { fireEvent, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderUi } from '../../helpers/ui'

const scan: Record<string, unknown> = {}
vi.mock('@/hooks/student/useIdCards', () => ({
  getIdCardQrImageUrl: (g: string) => `/qr/${g}`,
  useScanIdCardQr: () => scan,
}))

import { IdCardQrImage, IdCardQrScan } from '@/components/student/IdCardQr'

const RESULT = { studentName: 'Kato Samuel', studentRegNo: '2025001', hasActiveCard: true, cardExpiryDate: '2029-04-01', cardStatus: 0 }
beforeEach(() => {
  Object.assign(scan, { data: undefined, isPending: false, isError: false, isSuccess: false, error: null, mutate: vi.fn() })
})

it('shows the fallback when the QR picture can\'t be loaded', () => {
  renderUi(<IdCardQrImage studentGuid="s1" fallback={<div>QR code not available</div>} />)
  const img = screen.getByAltText('ID card QR code')
  expect(img).toHaveAttribute('src', '/qr/s1')
  fireEvent.error(img)
  expect(screen.getByText('QR code not available')).toBeInTheDocument()
})

describe('Verify QR', () => {
  it('looks up the student and shows the result', async () => {
    const { user, rerender } = renderUi(<IdCardQrScan studentGuid="s1" />)
    await user.click(screen.getByRole('button', { name: /Verify QR/ }))
    expect(scan.mutate).toHaveBeenCalledWith('s1')
    Object.assign(scan, { data: RESULT, isSuccess: true })
    rerender(<IdCardQrScan studentGuid="s1" />)
    for (const t of ['Active', 'Kato Samuel', '2025001', '01/04/2029']) expect(screen.getByText(t)).toBeInTheDocument()
  })

  it.each([[0, 'No active card'], [null, 'No active card'], [1, 'Expired'], [2, 'Revoked']])('no active card (status %s): %s', (cardStatus, label) => {
    Object.assign(scan, { data: { ...RESULT, hasActiveCard: false, cardStatus }, isSuccess: true })
    renderUi(<IdCardQrScan studentGuid="s1" />)
    expect(screen.getByText(label).style.color).toBe('var(--red)')
  })

  it('says so when the scan returns nothing, or fails', () => {
    Object.assign(scan, { data: null, isSuccess: true })
    const { rerender } = renderUi(<IdCardQrScan studentGuid="s1" />)
    expect(screen.getByText('The scan returned no details.')).toBeInTheDocument()
    Object.assign(scan, { data: undefined, isSuccess: false, isError: true, error: new Error('Student not found') })
    rerender(<IdCardQrScan studentGuid="s1" />)
    expect(screen.getByRole('alert')).toHaveTextContent('Student not found')
    scan.error = new Error('')
    rerender(<IdCardQrScan studentGuid="s1" />)
    expect(screen.getByRole('alert')).toHaveTextContent('Could not verify the QR code.')
  })
})
