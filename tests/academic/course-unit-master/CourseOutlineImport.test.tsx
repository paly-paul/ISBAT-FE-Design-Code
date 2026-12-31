// Course Outline step: Download Template and Import Excel, in Add and Edit
// (course-unit-management-page.md). Only the API client is mocked.
import { useState } from 'react'
import { screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderUi } from '../../helpers/ui'

const m = vi.hoisted(() => ({ get: vi.fn(), form: vi.fn(), put: vi.fn(), blob: vi.fn(), download: vi.fn() }))
vi.mock('@/lib/api/client', async () => ({
  ...(await vi.importActual<object>('@/lib/api/client')),
  apiGet: m.get, apiPostForm: m.form, apiPut: m.put, apiGetBlob: m.blob,
}))
vi.mock('@/lib/downloadBlob', () => ({ downloadBlob: m.download }))
import { CourseUnitFormModal } from '@/components/modals/academic/CourseUnitFormModal'

const OUTLINES = '/api/v1/academic/courseunit-outlines/by-courseunit'
const topic = (g: string, text: string, n: number) => ({ courseUnitTopicGuid: g, courseUnitTopicCode: g, courseUnitTopicDetails: text, studySequence: n, taughtBy: 2 })
const saved = (unit: string) => [
  { courseUnitOutlineGuid: 'o1', courseUnitGuid: unit, chapter: 1, chapterName: 'Basics', topics: [topic('t1', 'Imported variables', 1)] },
  { courseUnitOutlineGuid: 'o2', courseUnitGuid: unit, chapter: 2, chapterName: 'Loops', topics: [topic('t2', 'Imported loops', 2)] },
]
const preview = { courseUnitGuid: '', courseUnitCode: '', courseUnitName: '', canImport: true, addedCount: 2, updatedCount: 0, movedCount: 0, unchangedCount: 0, errors: [] as unknown[], chapters: [] }
const editUnit = { courseUnitGuid: 'u-edit', courseUnitCode: 'CS1', courseUnitName: 'Prog', maxCredits: 3, chapterCount: 2, mid: 1, cw: 1, ca: 1, cwWeightage: 15, cbtWeightage: 15, ueWeightage: 70, approved: 1, syllabus: null, courseUnitRepetitionGuid: null }

const create = vi.fn()
function Host({ mode }: { mode: 'new' | 'edit' }) {
  const [open, setOpen] = useState(true)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>Open form</button>
      <CourseUnitFormModal
        mode={mode} isOpen={open} onClose={() => setOpen(false)} showToast={vi.fn()} courseUnitGuid={mode === 'edit' ? 'u-edit' : null}
        createCourseUnit={{ mutate: (i, o) => { create(i); o?.onSuccess?.({ courseUnitGuid: 'u-new' } as never) }, isPending: false }}
        updateCourseUnit={{ mutate: vi.fn(), isPending: false }}
      />
    </>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  m.get.mockImplementation(async (url: string) => {
    if (url.includes('u-edit') && url.includes('details')) return { courseUnit: editUnit, outlines: saved('u-edit') }
    if (url.includes('check-availability')) return { codeExists: false, nameExists: false }
    return []
  })
  m.form.mockImplementation(async (url: string) => (url.includes('preview=true') ? preview : saved('x')))
  m.put.mockResolvedValue([])
  m.blob.mockResolvedValue({ blob: new Blob(['x']), filename: 'CS1_outline.xlsx' })
})

type User = ReturnType<typeof renderUi>['user']
const box = (label: RegExp) => [...document.querySelectorAll('.lbl')].find(l => label.test(l.textContent ?? ''))!.parentElement!.querySelector('input') as HTMLInputElement
const importBtn = () => screen.getByRole('button', { name: /Import Excel/ })
const chapterCount = () => document.querySelector('.fsm-sidebar')!.textContent
async function addToStep2(user: User) {
  await user.type(box(/^Unit Code/), 'CS1')
  await user.type(box(/^Unit Name/), 'Prog')
  await user.type(box(/^No\. of Chapters/), '2')
  await user.type(box(/^Credits/), '3')
  expect(screen.queryByRole('button', { name: /Import Excel/ })).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: /Save & Continue/ }))
  await screen.findByText('Chapter Title')
}
async function pickFile(user: User) {
  await user.upload(await screen.findByLabelText('Outline Excel file'), new File(['x'], 'o.xlsx'))
}
async function importFile(user: User) {
  await user.click(importBtn())
  await pickFile(user)
  const confirm = screen.getByRole('button', { name: /Confirm Import/ })
  await waitFor(() => expect(confirm).toBeEnabled())
  await user.click(confirm)
  await screen.findByDisplayValue('Imported variables')
}

describe('Add', () => {
  it('template, preview and import use the new unit; the topics show at once and the next save keeps them', async () => {
    const { user } = renderUi(<Host mode="new" />)
    await addToStep2(user)
    await user.click(screen.getByRole('button', { name: /Download Template/ }))
    await waitFor(() => expect(m.download).toHaveBeenCalled())
    expect(m.blob).toHaveBeenCalledWith(`${OUTLINES}/u-new/import-template`)

    await importFile(user) // untouched blank chapters: no warning on the way
    expect(m.form.mock.calls.map(c => c[0])).toEqual([`${OUTLINES}/u-new/import?preview=true`, `${OUTLINES}/u-new/import`])

    await user.click(screen.getByRole('button', { name: /Save Course Unit/ }))
    const [url, body] = m.put.mock.calls[0]
    expect(url).toBe(`${OUTLINES}/u-new`)
    expect(body).toMatchObject([
      { courseUnitOutlineGuid: 'o1', chapterName: 'Basics', topics: [{ courseUnitTopicGuid: 't1', courseUnitTopicDetails: 'Imported variables' }] },
      { courseUnitOutlineGuid: 'o2', chapterName: 'Loops', topics: [{ courseUnitTopicGuid: 't2', courseUnitTopicDetails: 'Imported loops' }] },
    ])
  })

  it('asks before importing over typed topics; Keep editing keeps them, Discard goes back to blank chapters', async () => {
    const { user } = renderUi(<Host mode="new" />)
    await addToStep2(user)
    await user.type(screen.getByPlaceholderText('Chapter 1 title'), 'Typed')
    await user.click(importBtn())
    expect(screen.getByText('Discard changes?')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Keep editing' }))
    expect(screen.getByPlaceholderText('Chapter 1 title')).toHaveValue('Typed')

    await user.click(importBtn())
    await user.click(screen.getByRole('button', { name: /Discard & import/ }))
    expect(await screen.findByLabelText('Outline Excel file')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Chapter 1 title')).toHaveValue('')
    expect(chapterCount()).toContain('(2/2)')
  })

  it('closes without a warning after an import, and the next new unit starts clean', async () => {
    const { user } = renderUi(<Host mode="new" />)
    await addToStep2(user)
    await importFile(user)
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByText('Discard changes?')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Open form' }))
    await addToStep2(user)
    expect(screen.queryByDisplayValue('Imported variables')).not.toBeInTheDocument()
    await user.click(importBtn())
    expect(screen.queryByText('Discard changes?')).not.toBeInTheDocument()
    expect(await screen.findByLabelText('Outline Excel file')).toBeInTheDocument()
  })
})

it('Edit: import still uses the edited unit', async () => {
  const { user } = renderUi(<Host mode="edit" />)
  await waitFor(() => expect(box(/^Unit Code/)).toHaveValue('CS1'))
  await user.click(screen.getByRole('button', { name: /Save & Continue/ }))
  await screen.findByDisplayValue('Imported variables')
  await importFile(user)
  expect(m.form.mock.calls.map(c => c[0])).toEqual([`${OUTLINES}/u-edit/import?preview=true`, `${OUTLINES}/u-edit/import`])
})

it('preview: counts when it can be imported, only the errors when it cannot', async () => {
  const { user } = renderUi(<Host mode="new" />)
  await addToStep2(user)
  await user.click(importBtn())
  await pickFile(user)
  expect(await screen.findByText('2 added')).toBeInTheDocument()
  m.form.mockResolvedValueOnce({ ...preview, canImport: false, errors: [{ rowNumber: 3, message: 'DESCRIPTION is required' }] })
  await pickFile(user)
  expect(await screen.findByText('Row 3: DESCRIPTION is required')).toBeInTheDocument()
  expect(screen.queryByText(/\d (added|updated|moved|unchanged)$/)).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: /Confirm Import/ })).toBeDisabled()
})
