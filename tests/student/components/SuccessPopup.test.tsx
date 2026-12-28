// Success message: countdown, closing by hand and closing by itself.
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { SuccessPopup } from '@/components/modals/shared/SuccessPopup'

const onClose = vi.fn()
beforeEach(() => { vi.useFakeTimers(); onClose.mockClear() })
afterEach(() => { vi.useRealTimers() })

it('counts down and closes by itself after 5 seconds', () => {
  render(<SuccessPopup title="Saved" subtitle="All done." onClose={onClose} />)
  expect(screen.getByText('Saved')).toBeInTheDocument()
  expect(screen.getByText('All done.')).toBeInTheDocument()
  expect(screen.getByText('5')).toBeInTheDocument()
  act(() => { vi.advanceTimersByTime(2000) })
  expect(screen.getByText('3')).toBeInTheDocument()
  expect(onClose).not.toHaveBeenCalled()
  act(() => { vi.advanceTimersByTime(3000) })
  expect(onClose).toHaveBeenCalledTimes(1)
})

it('closes from Continue or ✕', () => {
  render(<SuccessPopup title="Saved" onClose={onClose} />)
  fireEvent.click(screen.getByRole('button', { name: /Continue/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Close' }))
  expect(onClose).toHaveBeenCalledTimes(2)
})
