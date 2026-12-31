import { useState } from 'react'
import { screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { InfiniteSearchSelect } from '@/components/InfiniteSearchSelect'
import { dropdownAsPage } from '@/lib/pagination'
import { renderUi } from '../helpers/ui'

const campuses = [
  { guid: 'c1', code: 'KLA', name: 'Main Campus' },
  { guid: 'c2', code: 'EBB', name: 'Lake Campus' },
]
// Like GET /campus/dropdown: matches the code as well as the name.
const search = vi.fn(async (q: string) => campuses.filter(c => `${c.code} ${c.name}`.toLowerCase().includes(q.toLowerCase())))

function Campus({ serverFiltered }: { serverFiltered?: boolean }) {
  const [value, setValue] = useState('')
  return (
    <InfiniteSearchSelect
      queryKey={['campus-test']}
      fetchPage={dropdownAsPage(search)}
      toOption={(c: (typeof campuses)[number]) => ({ value: c.guid, label: c.name })}
      allLabel="All campuses"
      value={value}
      onChange={setValue}
      serverFiltered={serverFiltered}
    />
  )
}
const optionTitles = () => [...document.querySelectorAll('.ss-opts [data-idx]')].map(o => o.getAttribute('title'))
const shown = () => document.querySelector('.ss-label')?.textContent

describe('InfiniteSearchSelect serverFiltered', () => {
  it('lists a campus found by code, and Enter picks it rather than "All campuses"', async () => {
    const { user } = renderUi(<Campus serverFiltered />)
    await user.click(screen.getByRole('button', { name: /All campuses/ }))
    await waitFor(() => expect(optionTitles()).toEqual(['All campuses', 'Main Campus', 'Lake Campus']))
    const box = screen.getByPlaceholderText('Search…')

    await user.type(box, 'ebb{Enter}') // still loading: picks nothing
    expect(shown()).toBe('All campuses')
    await waitFor(() => expect(optionTitles()).toEqual(['Lake Campus']))
    await user.type(box, '{Enter}')
    expect(shown()).toBe('Lake Campus')
  })

  it('hides the current pick from a search it does not match, and still offers "All campuses"', async () => {
    const { user } = renderUi(<Campus serverFiltered />)
    await user.click(screen.getByRole('button', { name: /All campuses/ }))
    await user.click(await screen.findByTitle('Lake Campus'))
    await user.click(screen.getByRole('button', { name: /Lake Campus/ }))
    await user.type(screen.getByPlaceholderText('Search…'), 'kla')
    await waitFor(() => expect(optionTitles()).toEqual(['Main Campus']))
    expect(shown()).toBe('Lake Campus')
    await user.clear(screen.getByPlaceholderText('Search…'))
    await user.click(await screen.findByTitle('All campuses'))
    expect(shown()).toBe('All campuses')
  })

  it('still filters by label where serverFiltered is not set', async () => {
    const { user } = renderUi(<Campus />)
    await user.click(screen.getByRole('button', { name: /All campuses/ }))
    await screen.findByTitle('Lake Campus')
    await user.type(screen.getByPlaceholderText('Search…'), 'ebb')
    expect(await screen.findByText('No matches')).toBeInTheDocument()
  })
})
