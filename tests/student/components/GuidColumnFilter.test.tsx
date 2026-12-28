// Column filter (GuidColumnFilter), part 2 of the Student Master doc.
import { useState } from 'react'
import { screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { renderUi } from '../../helpers/ui'
import { GuidColumnFilter } from '@/components/GuidColumnFilter'

const OPTIONS = [{ value: 'p1', label: 'BBA' }, { value: 'p2', label: 'BSc IT' }, { value: 'p3', label: 'BSc AI' }]
const onSelect = vi.fn()
const onClear = vi.fn()

function Filter({ active = [] as string[], options = OPTIONS, isLoading = false }) {
  const [open, setOpen] = useState(false)
  return (
    <table><thead><tr>
      <GuidColumnFilter
        label="Programme" options={options} isLoading={isLoading} isOpen={open} activeFilter={active}
        onToggle={() => setOpen(v => !v)} onClose={() => setOpen(false)}
        onSelect={v => { onSelect(v); setOpen(false) }} onClear={() => { onClear(); setOpen(false) }}
      />
    </tr></thead></table>
  )
}
const panel = () => document.querySelector('.col-filter-drop') as HTMLElement
async function openWith(props: Parameters<typeof Filter>[0] = {}) {
  onSelect.mockReset(); onClear.mockReset()
  const { user } = renderUi(<Filter {...props} />)
  await user.click(screen.getByText('Programme'))
  return user
}

describe('GuidColumnFilter', () => {
  it('opens with the current choice ticked', async () => {
    await openWith({ active: ['p2'] })
    expect(within(panel()).getAllByRole('checkbox').map(c => [(c.closest('label') as HTMLElement).textContent, (c as HTMLInputElement).checked]))
      .toEqual([['Select All', false], ['BBA', false], ['BSc IT', true], ['BSc AI', false]])
  })

  it('searches, and Select All ticks only the options shown', async () => {
    const user = await openWith()
    await user.type(screen.getByPlaceholderText('Search Programme…'), 'bsc')
    expect(within(panel()).queryByLabelText('BBA')).not.toBeInTheDocument()
    await user.click(within(panel()).getByLabelText('Select All'))
    await user.click(screen.getByRole('button', { name: 'OK' }))
    expect(onSelect).toHaveBeenCalledWith(['p2', 'p3'])
  })

  it('applies nothing on Cancel or a click outside', async () => {
    const user = await openWith()
    await user.click(within(panel()).getByLabelText('BBA'))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(panel()).toBeNull()

    await user.click(screen.getByText('Programme'))
    expect(within(panel()).getByLabelText('BBA')).not.toBeChecked()
    await user.click(panel().previousElementSibling as HTMLElement)
    expect(panel()).toBeNull()
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('clears on Reset', async () => {
    const user = await openWith({ active: ['p1'] })
    await user.click(screen.getByRole('button', { name: 'Reset' }))
    expect(onClear).toHaveBeenCalledTimes(1)
  })

  it('says "No matches", or that the options are still loading', async () => {
    const user = await openWith()
    await user.type(screen.getByPlaceholderText('Search Programme…'), 'zzz')
    expect(screen.getByText('No matches')).toBeInTheDocument()
  })
  it('shows a loading line while the options load', async () => {
    await openWith({ options: [], isLoading: true })
    expect(screen.getByRole('status')).toHaveTextContent('Loading programmes…')
    expect(screen.queryByText('No matches')).not.toBeInTheDocument()
  })
})
