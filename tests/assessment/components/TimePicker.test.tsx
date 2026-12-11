import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import TimePicker from '@/components/TimePicker'

describe('TimePicker typed input validation', () => {
  it('does not show an error when a partial time loses focus', () => {
    const onChange = vi.fn()
    render(<TimePicker value="" onChange={onChange} />)

    const input = screen.getByPlaceholderText('hh:mm')
    fireEvent.change(input, { target: { value: '9:' } })
    fireEvent.blur(input)

    expect(screen.queryByText('Enter a time like 09:30 AM')).not.toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('shows an error after a complete but invalid time loses focus', () => {
    const onChange = vi.fn()
    render(<TimePicker value="" onChange={onChange} />)

    const input = screen.getByPlaceholderText('hh:mm')
    fireEvent.change(input, { target: { value: '25:60' } })
    expect(screen.queryByText('Enter a time like 09:30 AM')).not.toBeInTheDocument()

    fireEvent.blur(input)

    expect(screen.getByText('Enter a time like 09:30 AM')).toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('clears a completed-time error as the user edits again', () => {
    render(<TimePicker value="" onChange={() => {}} />)

    const input = screen.getByPlaceholderText('hh:mm')
    fireEvent.change(input, { target: { value: '25:60' } })
    fireEvent.blur(input)
    fireEvent.change(input, { target: { value: '9:3' } })

    expect(screen.queryByText('Enter a time like 09:30 AM')).not.toBeInTheDocument()
  })
})
