// Repetition Tag: docs/academic-unit-tests/2-course-unit-master/REPETITION_TAG_UNIT_TESTS.md
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthError } from '@/lib/api/client'
import { createRepetitionTag, deleteRepetitionTag, getRepetitionTagDropdown, getRepetitionTagsPaged, updateRepetitionTag } from '@/lib/api/academic/repetitionTag'
import { fieldOf, pickOptionFor, shownIn } from '../../helpers/ui'
import { ALL, fail, params, pickFilter, rowAction, rowOf, show, wait } from '../core/helpers'

const api = vi.hoisted(() => ({ apiGet: vi.fn(), apiPost: vi.fn(), apiPut: vi.fn(), apiDelete: vi.fn() }))
const perms = vi.hoisted(() => ({ value: {} as Record<string, boolean> }))
vi.mock('@/lib/api/client', async o => ({ ...(await o<object>()), ...api }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }))
vi.mock('@/hooks/users/usePagePermissions', () => ({ usePagePermissions: () => perms.value }))
import Page from '@/app/academic/repetition-tag/page'

const tag = (n: number) => ({ courseUnitRepetitionGuid: `t${n}`, tagCode: `RT${n}`, tagName: `Tag ${n}`, programLevelGuid: 'l1', intLevel: 1, levelCode: 'BACH', levelName: 'Bachelor' })
let tags: ReturnType<typeof tag>[] = []
function serve(over: (url: string) => unknown = () => undefined) {
  api.apiGet.mockImplementation((url: string) => {
    const o = over(url); if (o !== undefined) return o
    if (url.includes('/program-levels/dropdown')) return Promise.resolve([{ guid: 'l1', name: 'Bachelor' }, { guid: 'l2', name: 'Diploma' }])
    if (url.includes('/course-unit-repetitions?')) {
      const page = Number(params(url).page)
      return Promise.resolve({ items: tags.slice((page - 1) * 10, page * 10), totalCount: tags.length })
    }
    return Promise.resolve(tags.find(t => url.endsWith(`/${t.courseUnitRepetitionGuid}`)))
  })
}
const listUrls = () => api.apiGet.mock.calls.map(c => c[0] as string).filter(u => u.includes('/course-unit-repetitions?'))
const last = () => params(listUrls().at(-1)!)
const SEARCH = 'Search by code or description…'
const codeBox = () => within(fieldOf('Repetition Tag Code')).getByRole('textbox') as HTMLInputElement
const nameBox = () => within(fieldOf('Description')).getByRole('textbox') as HTMLInputElement
beforeEach(() => {
  vi.clearAllMocks(); window.history.replaceState(null, '')
  perms.value = { ...ALL }; tags = [tag(1), tag(2)]; serve()
  api.apiPost.mockImplementation((_u: string, b: object) => { const t = { ...tag(9), ...b }; tags = [t, ...tags]; return Promise.resolve(t) })
  api.apiPut.mockResolvedValue({}); api.apiDelete.mockImplementation((u: string) => { tags = tags.filter(t => !u.endsWith(t.courseUnitRepetitionGuid)); return Promise.resolve(true) })
})
async function open() { const ui = show(<Page />); await screen.findByText('RT1'); return ui }
async function openAdd() { const ui = await open(); await ui.user.click(screen.getByRole('button', { name: 'Add Repetition Tag' })); return ui }
const submit = (name = 'Add Repetition Tag') => fireEvent.click(screen.getAllByRole('button', { name }).at(-1)!)
async function fill(user: Awaited<ReturnType<typeof open>>['user']) {
  await user.type(codeBox(), 'rt cu 1'); await user.type(nameBox(), ' Standard repeat '); await pickOptionFor(user, 'Programme Level', 'Bachelor')
}

describe('the list', () => {
  it('shows the tags, one page at a time', async () => {
    await open()
    expect(screen.getByText('Course Units Repetition Tag')).toBeInTheDocument()
    expect(rowOf('RT1')).toHaveTextContent('RT1Tag 1Bachelor')
    expect(last()).toEqual({ page: '1', pageNumber: '1', pageSize: '10' })
  })
  it('a failure gives the reason and a Retry, not "No data yet"', async () => {
    serve(u => u.includes('/course-unit-repetitions?') ? fail('Service down') : undefined)
    const { user } = show(<Page />)
    expect(await screen.findByText("Couldn't load repetition tags")).toBeInTheDocument()
    expect(screen.getByText('Service down')).toBeInTheDocument()
    expect(screen.queryByText('No data yet')).toBeNull()
    expect(listUrls()).toHaveLength(1)
    serve()
    await user.click(screen.getByRole('button', { name: /Retry/ }))
    expect(await screen.findByText('RT1')).toBeInTheDocument()
  })
  it('search: two letters, one request once typing stops, from page 1', async () => {
    tags = Array.from({ length: 12 }, (_, i) => tag(i + 1))
    const { user } = await open()
    await user.click(screen.getByRole('button', { name: /Next/ }))
    await screen.findByText('RT11')
    const before = listUrls().length
    await user.type(screen.getByPlaceholderText(SEARCH), 'r'); await wait(450)
    expect(listUrls().slice(before).some(u => u.includes('search='))).toBe(false)
    await user.type(screen.getByPlaceholderText(SEARCH), 'ep')
    await waitFor(() => expect(last()).toMatchObject({ search: 'rep', page: '1' }))
    expect(listUrls().filter(u => u.includes('search='))).toHaveLength(1)
  })
  it('a search result opens View', async () => {
    const { user } = await open()
    await user.type(screen.getByPlaceholderText(SEARCH), 'rt')
    await user.click(await screen.findByRole('button', { name: /RT2/ }))
    expect(await screen.findByText(/View Repetition Tag/)).toBeInTheDocument()
  })
  it('filters by level on the server', async () => {
    await open()
    await pickFilter('Programme Level', 'Diploma')
    await waitFor(() => expect(last()).toMatchObject({ programLevelGuids: 'l2', page: '1' }))
  })
  it('empty: "No data yet", or "No results found" with Clear filters', async () => {
    tags = []
    show(<Page />)
    expect(await screen.findByText('No data yet')).toBeInTheDocument()
    await pickFilter('Programme Level', 'Diploma')
    expect(await screen.findByText('No results found')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Clear filters/i }))
    expect(await screen.findByText('No data yet')).toBeInTheDocument()
  })
  it('follows the permissions', async () => {
    perms.value = { get: true }
    await open()
    expect(screen.queryByRole('button', { name: 'Add Repetition Tag' })).toBeNull()
    fireEvent.click(within(rowOf('RT1')).getAllByRole('button')[0])
    await screen.findByRole('button', { name: 'View' })
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull()
  })
})

describe('Add', () => {
  it('needs all three fields; correcting one clears its error', async () => {
    const { user } = await openAdd()
    submit()
    for (const m of ['Repetition Tag Code is required', 'Description is required', 'Please select a Programme Level']) expect(screen.getByText(m)).toBeInTheDocument()
    await user.type(nameBox(), '  '); submit()
    expect(screen.getByText('Description is required')).toBeInTheDocument()
    await user.type(codeBox(), 'a')
    expect(screen.queryByText('Repetition Tag Code is required')).toBeNull()
    expect(codeBox().maxLength).toBe(50); expect(nameBox().maxLength).toBe(100)
    expect(api.apiPost).not.toHaveBeenCalled()
  })
  it('saves it trimmed, and it is in the list straight away', async () => {
    const { user } = await openAdd()
    await fill(user)
    expect(codeBox().value).toBe('RTCU1')
    submit()
    expect(await screen.findByText('Repetition Tag Added!')).toBeInTheDocument()
    expect(api.apiPost).toHaveBeenCalledWith('/api/v1/academic/course-unit-repetitions', { tagCode: 'RTCU1', tagName: 'Standard repeat', programLevelGuid: 'l1' })
    expect(await screen.findByText('RTCU1')).toBeInTheDocument()
  })
  it('puts the server’s refusals where they belong', async () => {
    const { user } = await openAdd()
    await fill(user)
    api.apiPost.mockRejectedValueOnce(new AuthError('duplicate_tag_code', 'dup'))
    submit()
    expect(await screen.findByText('A repetition tag with this code already exists.')).toBeInTheDocument()
    api.apiPost.mockRejectedValueOnce(new AuthError('bad_request', 'Program level not found.'))
    submit()
    expect(await screen.findByText('This programme level no longer exists. Pick another one.')).toBeInTheDocument()
    api.apiPost.mockRejectedValueOnce(new Error('Server is down'))
    submit()
    expect(await screen.findByText("Couldn't Add Repetition Tag")).toBeInTheDocument()
    expect(screen.getByText('Server is down')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Try Again/i }))
    expect(codeBox().value).toBe('RTCU1')
  })
  it('says when the levels can’t be loaded', async () => {
    serve(u => u.includes('/program-levels/') ? fail('Levels are down') : undefined)
    await openAdd()
    expect(await within(fieldOf('Programme Level')).findByText('Couldn’t load programme levels: Levels are down')).toBeInTheDocument()
  })
  it('asks before closing with changes; a click outside does nothing', async () => {
    const { user } = await openAdd()
    fireEvent.click(document.querySelector('.modal-overlay') as HTMLElement)
    expect(codeBox()).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(document.querySelector('#new-rep-tag-modal')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Add Repetition Tag' }))
    await user.type(codeBox(), 'x')
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(await screen.findByText(/Discard changes/i)).toBeInTheDocument()
  })
  it.each([['saved', true], ['refused', false]])('closed while saving, then %s: the next form opens empty', async (_n, ok) => {
    let done!: (v: unknown) => void, refuse!: (e: Error) => void
    const { user } = await openAdd()
    await fill(user)
    api.apiPost.mockReturnValueOnce(new Promise((r, j) => { done = r; refuse = j }))
    submit()
    expect(await screen.findByRole('button', { name: 'Adding…' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await user.click(await screen.findByRole('button', { name: /^Discard/ }))
    await user.click(screen.getByRole('button', { name: 'Add Repetition Tag' }))
    if (ok) done({}); else refuse(new Error('Too late'))
    if (!ok) expect(await screen.findByText('Too late')).toBeInTheDocument()
    await wait(30)
    expect(codeBox().value).toBe('')
    expect(screen.queryByText('Repetition Tag Added!')).toBeNull()
    expect(screen.queryByText("Couldn't Add Repetition Tag")).toBeNull()
  })
})

describe('Edit, View and Delete', () => {
  it('Edit loads the tag, then saves it', async () => {
    let answer!: (v: unknown) => void
    serve(u => u.endsWith('/t1') ? new Promise(r => { answer = r }) : undefined)
    const { user } = await open()
    await rowAction('RT1', 'Edit')
    expect(await screen.findByText('Loading repetition tag details…')).toBeInTheDocument()
    answer(tag(1))
    await waitFor(() => expect(codeBox().value).toBe('RT1'))
    expect(shownIn('Programme Level')).toBe('Bachelor')
    await user.clear(nameBox()); await user.type(nameBox(), 'New name')
    submit('Update Repetition Tag')
    expect(await screen.findByText('Repetition Tag Updated!')).toBeInTheDocument()
    expect(api.apiPut).toHaveBeenCalledWith('/api/v1/academic/course-unit-repetitions/t1', { tagCode: 'RT1', tagName: 'New name', programLevelGuid: 'l1' })
  })
  it.each(['Edit', 'View'])('%s says why it can’t load', async action => {
    serve(u => u.endsWith('/t1') ? Promise.reject(new AuthError('not_found', 'Tag was removed.')) : undefined)
    await open()
    await rowAction('RT1', action)
    expect(await screen.findByText("Couldn't Load Repetition Tag")).toBeInTheDocument()
    expect(screen.getByText('Tag was removed.')).toBeInTheDocument()
  })
  it('View shows the details, with Edit only when allowed', async () => {
    const { unmount } = await open()
    await rowAction('RT1', 'View')
    await screen.findByText(/View Repetition Tag/)
    expect(document.querySelector('.view-detail-grid')).toHaveTextContent('Repetition Tag CodeRT1Programme LevelBachelorDescriptionTag 1')
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }))
    await waitFor(() => expect(codeBox().value).toBe('RT1'))
    unmount(); perms.value = { get: true }
    await open()
    await rowAction('RT1', 'View')
    await waitFor(() => expect(document.querySelector('.view-detail-grid')).not.toBeNull())
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull()
  })
  it('Delete asks first, then removes the row', async () => {
    const { user } = await open()
    await rowAction('RT1', 'Delete')
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(api.apiDelete).not.toHaveBeenCalled()
    await rowAction('RT1', 'Delete')
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText('Repetition tag deleted successfully')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByText('RT1')).toBeNull())
  })
  it('a tag in use says how to free it', async () => {
    api.apiDelete.mockRejectedValueOnce(new AuthError('tag_in_use', 'x'))
    const { user } = await open()
    await rowAction('RT1', 'Delete'); await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText(/"RT1" is still used by one or more course units/)).toBeInTheDocument()
  })
  it('deleting the only tag on the last page goes back a page', async () => {
    tags = Array.from({ length: 11 }, (_, i) => tag(i + 1))
    const { user } = await open()
    await user.click(screen.getByRole('button', { name: /Next/ }))
    await screen.findByText('RT11')
    await rowAction('RT11', 'Delete'); await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText('RT1')).toBeInTheDocument()
  })
})

describe('requests', () => {
  it('sends only what is used, and copes with an empty answer', async () => {
    api.apiGet.mockResolvedValue(null)
    await expect(getRepetitionTagsPaged(2, 10, ' a ', ['x', 'y'])).resolves.toMatchObject({ items: [], totalCount: 0 })
    expect(api.apiGet).toHaveBeenLastCalledWith('/api/v1/academic/course-unit-repetitions?page=2&pageNumber=2&pageSize=10&search=a&programLevelGuids=x&programLevelGuids=y')
    await expect(getRepetitionTagDropdown()).resolves.toEqual([])
  })
  it('passes server errors on', async () => {
    const input = { tagCode: 'A', tagName: 'B', programLevelGuid: 'l1' }
    api.apiPost.mockReturnValue(fail('no')); api.apiPut.mockReturnValue(fail('no')); api.apiDelete.mockReturnValue(fail('no'))
    await expect(createRepetitionTag(input)).rejects.toThrow('no')
    await expect(updateRepetitionTag('t1', input)).rejects.toThrow('no')
    await expect(deleteRepetitionTag('t1')).rejects.toThrow('no')
    expect(api.apiDelete).toHaveBeenCalledWith('/api/v1/academic/course-unit-repetitions/t1')
  })
})
