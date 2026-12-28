// Document viewer pop-up, with the real file-type handling and a fake download.
import { screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { DocumentPreviewModal } from '@/components/modals/shared/DocumentPreviewModal'
import { renderUi } from '../../helpers/ui'

const fetchMock = vi.fn()
const openMock = vi.fn()
const onClose = vi.fn()
beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('fetch', fetchMock)
  vi.stubGlobal('open', openMock)
  URL.createObjectURL = vi.fn(() => 'blob:doc')
  URL.revokeObjectURL = vi.fn()
})
afterEach(() => { vi.unstubAllGlobals() })

const file = (bytes: BlobPart, type = '') => fetchMock.mockResolvedValue({ ok: true, blob: async () => new Blob([bytes], { type }) })
const show = (url: string | null, isOpen = true) => renderUi(<DocumentPreviewModal isOpen={isOpen} onClose={onClose} url={url} title="Proof" />)

it('shows a PDF and a picture', async () => {
  file('x')
  const { unmount } = show('https://files.example.com/a.pdf')
  expect(screen.getByText('Loading document…')).toBeInTheDocument()
  expect(await screen.findByTitle('Proof')).toHaveAttribute('src', 'blob:doc')
  unmount()
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:doc')
  show('https://files.example.com/a.png')
  expect(await screen.findByRole('img', { name: 'Proof' })).toHaveAttribute('src', 'blob:doc')
})

it('shows a Word file through the Office viewer', async () => {
  show('https://files.example.com/a.docx')
  expect((await screen.findByTitle('Proof')).getAttribute('src')).toContain(encodeURIComponent('https://files.example.com/a.docx'))
  expect(fetchMock).not.toHaveBeenCalled()
})

it('shows a text file', async () => {
  file('hello there')
  show('https://files.example.com/a.txt')
  expect(await screen.findByText('hello there')).toBeInTheDocument()
})

it("says when the type can't be shown, or the document can't be loaded", async () => {
  file(new Uint8Array([0, 1, 2]), 'application/zip')
  const { unmount } = show('https://files.example.com/a')
  expect(await screen.findByText('Preview Not Available')).toBeInTheDocument()
  unmount()
  fetchMock.mockResolvedValue({ ok: false })
  show('https://files.example.com/a.pdf')
  expect(await screen.findByText("Couldn't Load Document")).toBeInTheDocument()
  expect(screen.getByText(/may have expired/)).toBeInTheDocument()
})

it('downloads and closes', async () => {
  file('x')
  const { user } = show('https://files.example.com/a.pdf')
  await user.click(screen.getByRole('button', { name: /Download/ }))
  await waitFor(() => expect(openMock).toHaveBeenCalledWith('https://files.example.com/a.pdf', '_blank', 'noopener'))
  await user.click(screen.getByRole('button', { name: 'Close' }))
  expect(onClose).toHaveBeenCalledTimes(1)
})

it('shows nothing when closed or without a document', () => {
  show('https://files.example.com/a.pdf', false)
  show(null)
  expect(screen.queryByText('Proof')).not.toBeInTheDocument()
})
