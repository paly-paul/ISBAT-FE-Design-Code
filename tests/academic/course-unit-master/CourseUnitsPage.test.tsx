// Course Units: docs/academic-unit-tests/2-course-unit-master/COURSE_UNITS_UNIT_TESTS.md
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthError } from '@/lib/api/client'
import { checkCourseUnitAvailability, deleteCourseUnit, getCourseUnits } from '@/lib/api/academic/courseUnit'
import { fieldOf } from '../../helpers/ui'
import { ALL, fail, params, rowAction, rowOf, show, wait, openFilter } from '../core/helpers'

const api = vi.hoisted(() => ({ apiGet: vi.fn(), apiPostForm: vi.fn(), apiPutForm: vi.fn(), apiPut: vi.fn(), apiDelete: vi.fn() }))
const perms = vi.hoisted(() => ({ value: {} as Record<string, boolean> }))
vi.mock('@/lib/api/client', async o => ({ ...(await o<object>()), ...api }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }))
vi.mock('@/hooks/users/usePagePermissions', () => ({ usePagePermissions: () => perms.value }))
vi.mock('@/components/modals/shared/DocumentPreviewModal', () => ({ DocumentPreviewModal: ({ isOpen, url }: { isOpen: boolean; url: string | null }) => isOpen ? <div>Preview of {url}</div> : null }))
import Page from '@/app/academic/course-units/page'

const unit = (n: number, more: object = {}) => ({ courseUnitGuid: `u${n}`, courseUnitCode: `CU${n}`, courseUnitName: `Unit ${n}`, maxCredits: 3, chapterCount: 2 as number | null, courseUnitRepetitionGuid: null, courseUnitRepetitionName: null, mid: 1, cw: 1, ca: 0, approved: null, cbtWeightage: 15 as number | null, cwWeightage: 15 as number | null, ueWeightage: 70 as number | null, syllabus: null as string | null, ...more })
const topic = (n: number, seq: number, classes = 2) => ({ courseUnitTopicGuid: `tp${n}`, courseUnitTopicCode: `T${n}`, courseUnitTopicDetails: `Topic ${n}`, studySequence: seq, taughtBy: classes })
const OUTLINES = [
  { courseUnitOutlineGuid: 'o1', courseUnitGuid: 'u1', chapter: 1, chapterName: 'Basics', topics: [topic(2, 2), topic(1, 1)] },
  { courseUnitOutlineGuid: 'o2', courseUnitGuid: 'u1', chapter: 2, chapterName: 'Loops', topics: [topic(3, 1)] },
]
let units: ReturnType<typeof unit>[] = []
let outlines: typeof OUTLINES = OUTLINES
function serve(over: (url: string) => unknown = () => undefined) {
  api.apiGet.mockImplementation((url: string) => {
    const o = over(url); if (o !== undefined) return o
    if (url.includes('/courseunits?')) { const p = Number(params(url).pageNumber); return Promise.resolve({ items: units.slice((p - 1) * 10, p * 10), totalCount: units.length }) }
    if (url.includes('/check-availability')) return Promise.resolve({ codeExists: false, codeMessage: null, nameExists: false, nameMessage: null })
    if (url.includes('/course-unit-repetitions/dropdown')) return Promise.resolve([{ courseUnitRepetitionGuid: 'r1', tagCode: 'RT1', tagName: 'Repeat' }])
    if (url.includes('/program-master/dropdown')) return Promise.resolve([{ programGuid: 'p1', programCode: 'BIT', programName: 'Info Tech' }])
    const found = units.find(u => url.includes(`/courseunits/${u.courseUnitGuid}`))
    return Promise.resolve(url.endsWith('/details') ? { courseUnit: found, outlines } : found)
  })
}
const listUrls = () => api.apiGet.mock.calls.map(c => c[0] as string).filter(u => u.includes('/courseunits?'))
const last = () => params(listUrls().at(-1)!)
const box = (label: string) => within(fieldOf(label)).getByRole('textbox') as HTMLInputElement
const type = (label: string, v: string) => fireEvent.change(box(label), { target: { value: v } })
const weights = () => [...document.querySelectorAll('.wt-input')] as HTMLInputElement[]
const form = (call: unknown[]) => Object.fromEntries((call[1] as FormData).entries())
const next = () => fireEvent.click(screen.getByRole('button', { name: /Save & Continue/ }))
beforeEach(() => {
  vi.clearAllMocks(); window.history.replaceState(null, '')
  perms.value = { ...ALL }; units = [unit(1, { syllabus: 'http://old' }), unit(2, { mid: 0, cw: 0 })]; outlines = OUTLINES; serve()
  api.apiPostForm.mockImplementation((_u: string, f: FormData) => { const u = unit(9, { courseUnitCode: f.get('courseUnitCode') }); units = [u, ...units]; return Promise.resolve(u) })
  api.apiPutForm.mockResolvedValue({}); api.apiPut.mockResolvedValue([])
  api.apiDelete.mockImplementation((u: string) => { units = units.filter(x => !u.endsWith(x.courseUnitGuid)); return Promise.resolve(true) })
})
async function open() { const ui = show(<Page />); await screen.findByText('CU1'); return ui }
async function openAdd() { const ui = await open(); await ui.user.click(screen.getByRole('button', { name: /Add Course Unit/ })); return ui }
async function openEdit() { const ui = await open(); await rowAction('CU1', 'Edit'); await waitFor(() => expect(box('Unit Code').value).toBe('CU1')); return ui }
function fillStep1(chapters = '2') { type('Unit Code', 'it 201'); type('Unit Name', 'Algorithms'); type('Credits', '4'); type('No. of Chapters', chapters) }
const onStep2 = () => screen.findByText('Study Sequence')
const topicBoxes = () => screen.getAllByPlaceholderText('e.g. Introduction to Arrays') as HTMLInputElement[]
const numbers = () => [...document.querySelectorAll('.fsm-main input[type=number]')] as HTMLInputElement[]
const setClasses = (row: number, v: string) => fireEvent.change(numbers()[row * 2 + 1], { target: { value: v } })
const chapterTab = (name: string) => fireEvent.click(within(document.querySelector('.fsm-sidebar') as HTMLElement).getByText(name))
const title = (v: string) => fireEvent.change(document.querySelector('.fsm-main .fg input') as HTMLElement, { target: { value: v } })
const saveOutline = (name = 'Save Course Unit') => fireEvent.click(screen.getByRole('button', { name }))

describe('the list', () => {
  it('shows each unit', async () => {
    units.push(unit(3, { chapterCount: null }))
    await open()
    expect(screen.getByText('Course Units Master (Curriculum)')).toBeInTheDocument()
    expect(rowOf('CU1')).toHaveTextContent('CU1Unit 132 Attached')
    expect(rowOf('CU2')).toHaveTextContent('Missing')
    expect(rowOf('CU3')).toHaveTextContent('Unit 33— Missing')
    expect(last()).toEqual({ pageNumber: '1', pageSize: '10' })
  })
  it('a failure gives the reason and a Retry, not "No data yet"', async () => {
    serve(u => u.includes('/courseunits?') ? fail('Service down') : undefined)
    const { user } = show(<Page />)
    expect(await screen.findByText("Couldn't load course units")).toBeInTheDocument()
    expect(screen.getByText('Service down')).toBeInTheDocument()
    expect(screen.queryByText('No data yet')).toBeNull()
    serve()
    await user.click(screen.getByRole('button', { name: /Retry/ }))
    expect(await screen.findByText('CU1')).toBeInTheDocument()
  })
  it('a programme narrows it; a failed programme list says so', async () => {
    const { user, unmount } = await open()
    await user.click(screen.getByRole('button', { name: 'All Programmes' }))
    fireEvent.click(await screen.findByTitle('BIT — Info Tech'))
    await waitFor(() => expect(last()).toMatchObject({ programGuid: 'p1' }))
    unmount(); serve(u => u.includes('/program-master/') ? fail('Programmes are down') : undefined)
    const again = await open()
    await again.user.click(screen.getByRole('button', { name: 'All Programmes' }))
    expect(await screen.findByText('Couldn’t load programmes: Programmes are down')).toBeInTheDocument()
  })
  it('search: two letters, one request', async () => {
    const { user } = await open()
    await user.type(screen.getByPlaceholderText('Search by code or name…'), 'd'); await wait(450)
    expect(listUrls()).toHaveLength(1)
    await user.type(screen.getByPlaceholderText('Search by code or name…'), 'ata')
    await waitFor(() => expect(last().search).toBe('data'))
    expect(listUrls()).toHaveLength(2)
  })
  it('Mid / CW / CA filter by Yes or No', async () => {
    await open()
    openFilter('CW')
    fireEvent.click(await screen.findByRole('radio', { name: 'No' }))
    fireEvent.click(screen.getByRole('button', { name: 'OK' }))
    await waitFor(() => expect(last()).toMatchObject({ cw: '0', pageNumber: '1' }))
  })
  it('follows the permissions, and offers a syllabus only when there is one', async () => {
    perms.value = { get: true }
    await open()
    expect(screen.queryByRole('button', { name: /Add Course Unit/ })).toBeNull()
    fireEvent.click(within(rowOf('CU2')).getAllByRole('button')[0])
    await screen.findByRole('button', { name: 'View' })
    for (const n of ['Edit', 'Delete', 'View Syllabus', 'Download Syllabus']) expect(screen.queryByRole('button', { name: n })).toBeNull()
  })
  it('View Syllabus fetches a fresh link, or says why not', async () => {
    await open()
    units = [unit(1, { syllabus: 'http://fresh' })]
    await rowAction('CU1', 'View Syllabus')
    expect(await screen.findByText('Preview of http://fresh')).toBeInTheDocument()
    units = [unit(1)]
    await rowAction('CU1', 'View Syllabus')
    expect(await screen.findByText('Syllabus is no longer attached to this unit')).toBeInTheDocument()
    serve(u => u.endsWith('/courseunits/u1') ? fail('x') : undefined)
    await rowAction('CU1', 'View Syllabus')
    expect(await screen.findByText('Failed to load the syllabus document. Please try again.')).toBeInTheDocument()
  })
  it('Delete asks first, then removes the row; a refusal keeps it', async () => {
    const { user } = await open()
    await rowAction('CU1', 'Delete'); await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(api.apiDelete).not.toHaveBeenCalled()
    api.apiDelete.mockRejectedValueOnce(new Error('Unit is in use'))
    await rowAction('CU1', 'Delete'); await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText('Unit is in use')).toBeInTheDocument()
    expect(screen.getByText('CU1')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText('Course unit deleted successfully')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByText('CU1')).toBeNull())
  })
  it('deleting the only unit on the last page goes back a page', async () => {
    units = Array.from({ length: 11 }, (_, i) => unit(i + 1))
    const { user } = await open()
    await user.click(screen.getByRole('button', { name: /Next/ }))
    await screen.findByText('CU11')
    await rowAction('CU11', 'Delete'); await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText('CU1')).toBeInTheDocument()
  })
})

describe('step 1, Unit Details', () => {
  it('opens empty and checks each field', async () => {
    await openAdd()
    expect(weights().map(w => w.value)).toEqual(['25', '15', '50', '15', '100', '70'])
    next()
    for (const m of ['Unit Code is required', 'Unit Name is required', 'Credits is required']) expect(screen.getByText(m)).toBeInTheDocument()
    type('Credits', '0'); type('No. of Chapters', '0'); next()
    expect(screen.getByText('Credits must be at least 1')).toBeInTheDocument()
    expect(screen.getByText('No. of Chapters must be at least 1')).toBeInTheDocument()
    type('No. of Chapters', '101'); next()
    expect(screen.getByText('No. of Chapters must not exceed 100')).toBeInTheDocument()
    fireEvent.change(weights()[5], { target: { value: '60' } }); next()
    expect(screen.getByText('Final weights must add up to 100 (currently 90)')).toBeInTheDocument()
    expect([box('Unit Code').maxLength, box('Unit Name').maxLength]).toEqual([20, 100])
    expect(api.apiPostForm).not.toHaveBeenCalled()
  })
  it('100 chapters is allowed', async () => {
    await openAdd(); fillStep1('100'); next()
    await onStep2()
    expect(form(api.apiPostForm.mock.calls[0]).chapterCount).toBe('100')
  })
  it('Course Work keeps Class Test ticked; unticking shares its weight', async () => {
    await openAdd()
    const [cbt, cw] = within(fieldOf('Include In')).getAllByRole('checkbox') as HTMLInputElement[]
    expect(cbt).toBeDisabled()
    fireEvent.click(cw)
    expect(cbt).toBeEnabled()
    expect(+weights()[1].value).toBe(0)
    expect(+weights()[3].value + +weights()[5].value).toBe(100)
    fireEvent.click(cbt)
    expect(+weights()[5].value).toBe(100)
    fireEvent.click(cw)
    expect(cbt).toBeChecked()
  })
  it('a used code blocks saving; a used name only warns', async () => {
    serve(u => u.includes('/check-availability') ? Promise.resolve(u.includes('code=') ? { codeExists: true, codeMessage: 'Code is taken' } : { nameExists: true, nameMessage: 'Name is used' }) : undefined)
    await openAdd(); fillStep1()
    fireEvent.blur(box('Unit Code')); fireEvent.blur(box('Unit Name'))
    expect(await screen.findByText('Code is taken')).toBeInTheDocument()
    expect(await screen.findByText('Name is used')).toBeInTheDocument()
    next()
    expect(api.apiPostForm).not.toHaveBeenCalled()
    type('Unit Code', 'NEW1'); next()
    await onStep2()
  })
  it('saves the details, and the unit is in the list even without an outline', async () => {
    const { user } = await openAdd()
    fillStep1('')
    expect(box('Unit Code').value).toBe('IT201')
    next()
    await onStep2()
    expect(screen.getByText('Unit details saved')).toBeInTheDocument()
    const sent = form(api.apiPostForm.mock.calls[0])
    expect(sent).toEqual({ courseUnitCode: 'IT201', courseUnitName: 'Algorithms', maxCredits: '4', mid: '1', cw: '1', ca: '1', cbtWeightage: '15', cwWeightage: '15', ueWeightage: '70' })
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(await screen.findByText('IT201')).toBeInTheDocument()
  })
  it('going back after saving is locked and doesn’t create a second one', async () => {
    const { user } = await openAdd()
    fillStep1(); next(); await onStep2()
    await user.click(screen.getByRole('button', { name: /Back/ }))
    expect(screen.getByText(/Unit details already saved/)).toBeInTheDocument()
    next(); await onStep2()
    expect(api.apiPostForm).toHaveBeenCalledTimes(1)
  })
  it('says when the repetition tags can’t be loaded', async () => {
    serve(u => u.includes('/course-unit-repetitions/') ? fail('Tags are down') : undefined)
    await openAdd()
    expect(await within(fieldOf('Repetition Tag')).findByText('Couldn’t load repetition tags: Tags are down')).toBeInTheDocument()
  })
  it('puts the server’s refusals where they belong', async () => {
    await openAdd(); fillStep1()
    api.apiPostForm.mockRejectedValueOnce(new Error('Course unit with code IT201 already exists.')); next()
    expect(await screen.findByText('A course unit with this code already exists.')).toBeInTheDocument()
    api.apiPostForm.mockRejectedValueOnce(new AuthError('validation_error', 'Chapter count is wrong')); next()
    expect(await within(fieldOf('No. of Chapters')).findByText('Chapter count is wrong')).toBeInTheDocument()
    api.apiPostForm.mockRejectedValueOnce(new Error('Server is down')); next()
    expect(await screen.findByText("Couldn't Add Course Unit")).toBeInTheDocument()
  })
  it('asks before closing with changes; a click outside does nothing', async () => {
    const { user } = await openAdd()
    type('Unit Name', 'x')
    fireEvent.click(document.querySelector('.modal-overlay') as HTMLElement)
    expect(box('Unit Name').value).toBe('x')
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(await screen.findByText(/Discard changes/i)).toBeInTheDocument()
  })
  it('closed while creating: the next form is not tied to that unit', async () => {
    let done!: (v: unknown) => void
    const { user } = await openAdd()
    fillStep1()
    api.apiPostForm.mockReturnValueOnce(new Promise(r => { done = r }))
    next()
    expect(await screen.findByRole('button', { name: 'Saving…' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await user.click(await screen.findByRole('button', { name: /^Discard/ }))
    await user.click(screen.getByRole('button', { name: /Add Course Unit/ }))
    done(unit(9)); await wait(30)
    expect(box('Unit Code').value).toBe('')
    expect(screen.queryByText(/Unit details already saved/)).toBeNull()
    fillStep1(); next(); await onStep2()
    expect(api.apiPostForm).toHaveBeenCalledTimes(2)
  })
})

describe('Edit', () => {
  it('fills in the saved details; nothing changed means nothing sent', async () => {
    await openEdit()
    expect([box('Unit Name').value, box('Credits').value, box('No. of Chapters').value]).toEqual(['Unit 1', '3', '2'])
    expect([box('Unit Code').maxLength, box('Unit Name').maxLength]).toEqual([50, 200])
    next(); await onStep2()
    expect(api.apiPutForm).not.toHaveBeenCalled()
  })
  it('missing numbers are blank, and a blank chapter count isn’t sent', async () => {
    units[0] = unit(1, { chapterCount: null, cwWeightage: null, cbtWeightage: null, ueWeightage: null })
    await openEdit()
    expect(box('No. of Chapters').value).toBe('')
    expect([1, 3, 5].map(i => weights()[i].value)).toEqual(['', '', ''])
    fireEvent.change(weights()[5], { target: { value: '100' } })
    next(); await onStep2()
    expect(form(api.apiPutForm.mock.calls[0])).not.toHaveProperty('chapterCount')
  })
  it('a value changed, saved and changed back is saved again', async () => {
    const { user } = await openEdit()
    type('Credits', '5'); next(); await onStep2()
    await user.click(screen.getByRole('button', { name: /Back/ })); next(); await onStep2()
    expect(api.apiPutForm).toHaveBeenCalledTimes(1)
    await user.click(screen.getByRole('button', { name: /Back/ }))
    type('Credits', '3'); next(); await onStep2()
    expect(api.apiPutForm.mock.calls.map(c => form(c).maxCredits)).toEqual(['5', '3'])
  })
  it('a refused untick comes back with the reason', async () => {
    const { user } = await openEdit()
    const cw = () => within(fieldOf('Include In')).getAllByRole('checkbox')[1] as HTMLInputElement
    fireEvent.click(cw())
    api.apiPutForm.mockRejectedValueOnce(new AuthError('conflict', 'CW cannot be unticked: Coursework is scheduled for this course unit.'))
    next()
    expect(await screen.findByText(/CW cannot be unticked/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Try Again/i }))
    expect(cw()).toBeChecked()
    expect(weights()[1].value).toBe('15')
  })
  it('syllabus: attach, drop, remove and undo', async () => {
    const { user } = await openEdit()
    await user.click(screen.getByRole('button', { name: 'Remove the currently attached syllabus' }))
    expect(screen.getByText('Syllabus will be removed when you save')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Undo/ }))
    expect(screen.getByText('Currently attached syllabus')).toBeInTheDocument()
    await user.upload(document.querySelector('input[type=file]') as HTMLInputElement, new File(['x'], 'new.pdf', { type: 'application/pdf' }))
    expect(screen.getAllByText('new.pdf').length).toBeGreaterThan(0)
    await user.click(screen.getByRole('button', { name: 'Remove new.pdf' }))
    await user.click(screen.getByRole('button', { name: 'Remove the currently attached syllabus' }))
    next(); await onStep2()
    expect(form(api.apiPutForm.mock.calls[0]).removeSyllabus).toBe('true')
  })
  it('says why it can’t load', async () => {
    serve(u => u.endsWith('/details') ? Promise.reject(new AuthError('not_found', 'Unit was removed.')) : undefined)
    await open(); await rowAction('CU1', 'Edit')
    expect(await screen.findByText("Couldn't Load Course Unit")).toBeInTheDocument()
    expect(screen.getByText('Unit was removed.')).toBeInTheDocument()
  })
  it('saves the outline with the existing ids, in order', async () => {
    await openEdit(); next(); await onStep2()
    expect(topicBoxes().map(b => b.value)).toEqual(['Topic 1', 'Topic 2'])
    saveOutline('Update Course Unit')
    expect(await screen.findByText('Course Unit Updated!')).toBeInTheDocument()
    const [url, body] = api.apiPut.mock.calls[0]
    expect(url).toBe('/api/v1/academic/courseunit-outlines/by-courseunit/u1')
    expect(body[0]).toEqual({ courseUnitOutlineGuid: 'o1', chapter: 1, chapterName: 'Basics', topics: [
      { courseUnitTopicGuid: 'tp1', courseUnitTopicDetails: 'Topic 1', studySequence: 1, taughtBy: 2 },
      { courseUnitTopicGuid: 'tp2', courseUnitTopicDetails: 'Topic 2', studySequence: 2, taughtBy: 2 }] })
    expect(body[1]).toMatchObject({ courseUnitOutlineGuid: 'o2', chapter: 2 })
  })
})

describe('step 2, Course Outline', () => {
  async function outline(chapters = '2') { const ui = await openAdd(); fillStep1(chapters); next(); await onStep2(); return ui }
  it('has a chapter ready for each one, up to the limit', async () => {
    const { user } = await outline('3')
    expect(screen.getByText('(3/3)')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Add Chapter/ })).toBeDisabled()
    expect(screen.getByText('Chapter limit reached (3)')).toBeInTheDocument()
    await user.click(screen.getAllByTitle('Remove chapter')[2]); await user.click(screen.getAllByTitle('Remove chapter')[1])
    expect(screen.queryByTitle('Remove chapter')).toBeNull()
    expect(screen.getByRole('button', { name: /Add Chapter/ })).toBeEnabled()
  })
  it('the study sequence carries on across chapters', async () => {
    const { user } = await outline('')
    await user.click(screen.getByRole('button', { name: /Add Topic/ }))
    expect(numbers()[2].value).toBe('2')
    await user.click(screen.getByRole('button', { name: /Add Chapter/ }))
    expect(numbers()[0].value).toBe('3')
  })
  it('stops an incomplete outline and opens the chapter at fault', async () => {
    await outline()
    title('One'); fireEvent.change(topicBoxes()[0], { target: { value: 'Intro' } }); setClasses(0, '2')
    saveOutline()
    expect(await screen.findByText('Chapter title is required')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Chapter 2 title')).toBeInTheDocument()
    expect(screen.getByText('No of Classes is required for every topic')).toBeInTheDocument()
    expect(screen.getByText('Topic is required in every row')).toBeInTheDocument()
    expect(api.apiPut).not.toHaveBeenCalled()
  })
  it.each(['0', '-1', '1.5'])('refuses %s classes', async v => {
    await outline('1')
    title('One'); fireEvent.change(topicBoxes()[0], { target: { value: 'Intro' } }); setClasses(0, v)
    saveOutline()
    expect(await screen.findByText('No of Classes must be a whole number of at least 1')).toBeInTheDocument()
    expect(api.apiPut).not.toHaveBeenCalled()
    setClasses(0, '3')
    expect(screen.queryByText('No of Classes must be a whole number of at least 1')).toBeNull()
  })
  it('refuses a topic of only spaces', async () => {
    await outline('1')
    title('One'); fireEvent.change(topicBoxes()[0], { target: { value: '  ' } }); setClasses(0, '3')
    saveOutline()
    expect(await screen.findByText('Topic is required in every row')).toBeInTheDocument()
    expect(api.apiPut).not.toHaveBeenCalled()
  })
  it('saves a complete one', async () => {
    await outline()
    title('One'); fireEvent.change(topicBoxes()[0], { target: { value: 'Intro' } }); setClasses(0, '2')
    chapterTab('Chapter 2')
    title('Two'); fireEvent.change(topicBoxes()[0], { target: { value: 'More' } }); setClasses(0, '4')
    saveOutline()
    expect(await screen.findByText('Course Unit Saved!')).toBeInTheDocument()
    expect(api.apiPut.mock.calls[0][1][1]).toEqual({ courseUnitOutlineGuid: null, chapter: 2, chapterName: 'Two', topics: [{ courseUnitTopicGuid: null, courseUnitTopicDetails: 'More', studySequence: 2, taughtBy: 4 }] })
  })
  it.each([['saved', true], ['refused', false]])('closed while saving, then %s: the next form opens empty', async (_n, ok) => {
    let done!: (v: unknown) => void, refuse!: (e: Error) => void
    const { user } = await outline('1')
    title('One'); fireEvent.change(topicBoxes()[0], { target: { value: 'Intro' } }); setClasses(0, '2')
    api.apiPut.mockReturnValueOnce(new Promise((r, j) => { done = r; refuse = j }))
    saveOutline()
    await waitFor(() => expect(api.apiPut).toHaveBeenCalled())
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await user.click(await screen.findByRole('button', { name: /^Discard/ }))
    await user.click(screen.getByRole('button', { name: /Add Course Unit/ }))
    if (ok) done([]); else { refuse(new Error('Too late')); expect(await screen.findByText('Too late')).toBeInTheDocument() }
    await wait(30)
    expect(box('Unit Code').value).toBe('')
    expect(screen.queryByText('Course Unit Saved!')).toBeNull()
    expect(screen.queryByText("Couldn't Add Course Unit")).toBeNull()
  })
})

describe('View', () => {
  it('shows the details, outline and syllabus', async () => {
    const { user } = await open()
    await rowAction('CU1', 'View')
    await screen.findByText('Maximum Credits')
    const modal = document.querySelector('.modal') as HTMLElement
    expect(modal).toHaveTextContent('Repetition Tag—')
    expect(modal).toHaveTextContent('Total: 100 / 100')
    await user.click(screen.getByRole('tab', { name: /Outline/ }))
    expect(modal.textContent!.indexOf('Topic 1')).toBeLessThan(modal.textContent!.indexOf('Topic 2'))
    expect(modal).toHaveTextContent('Basics')
    await user.click(screen.getByRole('tab', { name: /Syllabus/ }))
    expect(screen.queryByText('No syllabus document has been attached to this unit.')).toBeNull()
  })
  it('no syllabus, and no Edit without the permission', async () => {
    perms.value = { get: true }
    const { user } = await open()
    await rowAction('CU2', 'View')
    await user.click(await screen.findByRole('tab', { name: /Syllabus/ }))
    expect(screen.getByText('No syllabus document has been attached to this unit.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Edit/ })).toBeNull()
  })
  it('says why it can’t load', async () => {
    serve(u => u.endsWith('/details') ? Promise.reject(new AuthError('x', 'Unit was removed.')) : undefined)
    await open(); await rowAction('CU1', 'View')
    expect(await screen.findByText('Unit was removed.')).toBeInTheDocument()
  })
})

describe('requests', () => {
  it('sends only what is used, and copes with an empty answer', async () => {
    api.apiGet.mockResolvedValue(null)
    await expect(getCourseUnits(2, 10, ' a ', { mid: 0, programGuid: 'p1' })).resolves.toMatchObject({ items: [], totalCount: 0 })
    expect(params(api.apiGet.mock.calls[0][0])).toEqual({ pageNumber: '2', pageSize: '10', search: 'a', mid: '0', programGuid: 'p1' })
    await checkCourseUnitAvailability('A1', '', 'u1')
    expect(params(api.apiGet.mock.calls[1][0])).toEqual({ code: 'A1', excludeGuid: 'u1' })
    api.apiDelete.mockReturnValueOnce(fail('no'))
    await expect(deleteCourseUnit('u1')).rejects.toThrow('no')
    expect(api.apiDelete).toHaveBeenCalledWith('/api/v1/academic/courseunits/u1')
  })
})
