import { screen, waitFor, within, act } from '@testing-library/react'
import { it, vi, expect } from 'vitest'
import { fieldOf, renderUi, shownIn } from '../helpers/ui'
const s = vi.hoisted(() => ({ calls: [] as unknown[], res: [] as any[] }))
vi.mock('@/components/finance/ReportExportControls', () => ({ ReportExportControls: () => null }))
vi.mock('@/lib/api/academic/programLevel', async o => ({ ...(await o<object>()), getProgramLevelsDropdown: () => Promise.resolve([{ guid: 'g1', name: 'Bachelors' }]) }))
vi.mock('@/lib/api/academic/courseUnitRepetitionMatrixReport', () => ({ exportRepetitionMatrixReport: vi.fn(), getRepetitionMatrixPreview: (g: unknown) => { s.calls.push(g); return new Promise((ok, no) => s.res.push({ ok, no })) } }))
import Page from '@/app/academic/reports/course-unit-repetition-matrix/page'
const row = (c: string) => ({ maxUnitCount: 1, rows: [{ tagCode: c, tagName: 'n', programLevelName: 'l', unitCodes: ['U'] }] })
const give = async (c: string) => { await act(async () => s.res.at(-1).ok(row(c))); await screen.findByText(c) }
it('refresh resets, keeps table, confirms', async () => {
  const { user } = renderUi(<Page />)
  await waitFor(() => expect(s.res.length).toBe(1)); await give('ALL1')
  expect(screen.queryByText('Report refreshed')).toBeNull()
  await user.click(within(fieldOf('Programme Level')).getAllByRole('button')[0])
  await user.click(within(document.querySelector('.ss-drop') as HTMLElement).getByText('Bachelors'))
  expect(screen.queryByText('ALL1')).toBeNull(); await give('BACH')
  expect(screen.queryByText('Report refreshed')).toBeNull()
  await user.click(screen.getByRole('button', { name: /Refresh/ }))
  expect(shownIn('Programme Level')).toBe('All programme levels'); expect(screen.getByText('BACH')).toBeInTheDocument()
  expect(s.calls).toEqual([[], ['g1'], []])
  await give('ALL2'); await screen.findByText('Report refreshed'); expect(screen.queryByText('BACH')).toBeNull()
  // second refresh with no filter set
  await user.click(screen.getByRole('button', { name: /Refresh/ })); expect(s.calls.length).toBe(4)
  await act(async () => s.res.at(-1).no(new Error('boom')))
  await screen.findByText('Couldn’t load the report')
})
